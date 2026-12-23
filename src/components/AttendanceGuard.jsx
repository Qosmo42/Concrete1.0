import { useMemo, useState } from 'react';
import {
  Check,
  X,
  ShieldCheck,
  AlertTriangle,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

function computeAttendanceMeta(attended, total) {
  if (!total || total <= 0) {
    return {
      pct: null,
      status: 'empty',
      verdict: 'Tap + Present or Edit to start tracking',
    };
  }
  const pct = (attended / total) * 100;
  if (pct >= 75) {
    const safeBunks = Math.floor((4 * attended - 3 * total) / 3);
    if (safeBunks > 0) {
      return {
        pct,
        status: 'safe',
        verdict: `Safe to bunk ${safeBunks} ${safeBunks === 1 ? 'lecture' : 'lectures'}`,
      };
    }
    return {
      pct,
      status: 'edge',
      verdict: 'Right at 75% — attend next class',
    };
  }
  const mustAttend = Math.max(1, Math.ceil(3 * total - 4 * attended));
  return {
    pct,
    status: 'danger',
    verdict: `Attend next ${mustAttend} ${mustAttend === 1 ? 'lecture' : 'lectures'} straight for 75%`,
  };
}

export default function AttendanceGuard() {
  const { subjects, attendance = {}, updateAttendance } = useApp();
  const [editingCode, setEditingCode] = useState(null);
  const [draftAttended, setDraftAttended] = useState('');
  const [draftTotal, setDraftTotal] = useState('');

  const overallStats = useMemo(() => {
    let attended = 0;
    let total = 0;
    for (const sub of subjects) {
      const rec = attendance[sub.code];
      if (rec && rec.total > 0) {
        attended += Number(rec.attended || 0);
        total += Number(rec.total || 0);
      }
    }
    return {
      attended,
      total,
      pct: total > 0 ? (attended / total) * 100 : null,
    };
  }, [subjects, attendance]);

  function openEditor(code) {
    const rec = attendance[code] || { attended: 0, total: 0 };
    setEditingCode(code);
    setDraftAttended(String(rec.attended || 0));
    setDraftTotal(String(rec.total || 0));
  }

  function saveEditor(code, e) {
    e.preventDefault();
    const total = Math.max(0, Math.floor(Number(draftTotal) || 0));
    const attended = Math.min(total, Math.max(0, Math.floor(Number(draftAttended) || 0)));
    updateAttendance(code, 'set', { attended, total });
    setEditingCode(null);
  }

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            {overallStats.pct !== null && overallStats.pct < 75 ? (
              <AlertTriangle className="h-4 w-4 text-[var(--accent)]" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
            )}
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              75% Attendance Guard
            </h2>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
            Track PEC&apos;s 75% rule per subject — see exact safe bunks or recovery classes needed.
          </p>
        </div>

        <span
          className={`inline-flex w-fit items-center rounded-full border px-3 py-1 font-mono text-[11.5px] font-medium ${
            overallStats.pct === null
              ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
              : overallStats.pct >= 75
              ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]'
              : 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]'
          }`}
        >
          {overallStats.pct === null
            ? 'Not logged yet'
            : `${overallStats.pct.toFixed(1)}% Overall (${overallStats.attended}/${overallStats.total})`}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {subjects.map((sub) => {
          const rec = attendance[sub.code] || { attended: 0, total: 0 };
          const meta = computeAttendanceMeta(rec.attended, rec.total);
          const isEditing = editingCode === sub.code;

          return (
            <div
              key={sub.code}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11.5px] font-semibold text-[var(--text-primary)]">
                        {sub.code}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {rec.attended}/{rec.total}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--text-secondary)]">
                      {sub.name}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 font-serif text-[20px] font-semibold leading-none ${
                      meta.status === 'safe'
                        ? 'text-[var(--success)]'
                        : meta.status === 'edge'
                        ? 'text-[var(--warning)]'
                        : meta.status === 'danger'
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {meta.pct === null ? '—' : `${meta.pct.toFixed(0)}%`}
                  </span>
                </div>

                {/* Progress Bar with 75% Marker */}
                <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      meta.status === 'safe'
                        ? 'bg-[var(--success)]'
                        : meta.status === 'edge'
                        ? 'bg-[var(--warning)]'
                        : 'bg-[var(--accent)]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, meta.pct || 0))}%` }}
                  />
                  <span
                    title="75% PEC Minimum"
                    className="absolute bottom-0 top-0 w-[1.5px] bg-[var(--text-primary)]/45"
                    style={{ left: '75%' }}
                  />
                </div>

                <p
                  className={`mt-2 text-[11.5px] font-medium ${
                    meta.status === 'safe'
                      ? 'text-[var(--success)]'
                      : meta.status === 'edge'
                      ? 'text-[var(--warning)]'
                      : meta.status === 'danger'
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {meta.verdict}
                </p>
              </div>

              {isEditing ? (
                <form
                  onSubmit={(e) => saveEditor(sub.code, e)}
                  className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3"
                >
                  <input
                    type="number"
                    min="0"
                    value={draftAttended}
                    onChange={(e) => setDraftAttended(e.target.value)}
                    placeholder="Attended"
                    className="w-20 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-[12px] text-[var(--text-muted)]">/</span>
                  <input
                    type="number"
                    min="0"
                    value={draftTotal}
                    onChange={(e) => setDraftTotal(e.target.value)}
                    placeholder="Total"
                    className="w-20 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCode(null)}
                    className="rounded-lg px-2 py-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateAttendance(sub.code, 'present')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-2.5 py-1 text-[11.5px] font-medium text-[var(--success)] transition-colors hover:bg-[var(--success)] hover:text-white dark:hover:text-[#151413]"
                    >
                      <Check className="h-3 w-3 stroke-[2.5]" />
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAttendance(sub.code, 'absent')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
                    >
                      <X className="h-3 w-3 stroke-[2.5]" />
                      Absent
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditor(sub.code)}
                      title="Set current attended / total classes"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    {rec.total > 0 && (
                      <button
                        type="button"
                        onClick={() => updateAttendance(sub.code, 'reset')}
                        title="Reset attendance for this subject"
                        className="rounded-lg p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
